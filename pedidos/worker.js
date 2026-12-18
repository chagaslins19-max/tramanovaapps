// Serviço de pedidos da loja TramaNova (Cloudflare Worker).
//
// POST /                 recebe um pedido do formulário do site, guarda no banco e avisa no WhatsApp
// GET  /painel           painel privado com todos os pedidos (protegido pelo Cloudflare Access)
// GET  /painel/api       lista os pedidos
// POST /painel/api/:id   muda status ou nota de um pedido
// DELETE /painel/api/:id apaga um pedido
//
// Segredos (não ficam no código): WHATSAPP_PHONE e CALLMEBOT_KEY. Veja pedidos/LEIA-ME.md.

import PAINEL from './painel.html';

const ORIGENS = ['https://tramanovaapps.com.br', 'https://www.tramanovaapps.com.br', 'https://chagaslins19-max.github.io'];
const STATUS = ['novo', 'conversando', 'orcamento', 'fechado', 'arquivado'];

const corta = (v, n) => String(v ?? '').trim().slice(0, n);
const json = (d, s = 200, h = {}) => new Response(JSON.stringify(d), { status: s, headers: { 'Content-Type': 'application/json; charset=utf-8', ...h } });
const cors = origin => ({
  'Access-Control-Allow-Origin': ORIGENS.includes(origin) ? origin : ORIGENS[0],
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type',
  'Vary': 'Origin'
});

// ---------- Verificação do login do Cloudflare Access ----------
const b64url = s => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((s.length + 3) % 4)), c => c.charCodeAt(0));
let chaves = null, chavesEm = 0;
async function acessoValido(req, env) {
  if (!env.ACCESS_TEAM || !env.ACCESS_AUD) return false; // sem configuração, o painel fica fechado
  const token = req.headers.get('Cf-Access-Jwt-Assertion');
  if (!token) return false;
  const [h, p, sig] = token.split('.');
  if (!sig) return false;
  try {
    const head = JSON.parse(new TextDecoder().decode(b64url(h)));
    const body = JSON.parse(new TextDecoder().decode(b64url(p)));
    const agora = Date.now() / 1000;
    const aud = Array.isArray(body.aud) ? body.aud : [body.aud];
    if (!aud.includes(env.ACCESS_AUD) || body.exp < agora || body.iss !== `https://${env.ACCESS_TEAM}`) return false;
    if (!chaves || Date.now() - chavesEm > 3600e3) {
      const r = await fetch(`https://${env.ACCESS_TEAM}/cdn-cgi/access/certs`);
      chaves = (await r.json()).keys; chavesEm = Date.now();
    }
    const jwk = chaves.find(k => k.kid === head.kid);
    if (!jwk) return false;
    const key = await crypto.subtle.importKey('jwk', jwk, { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' }, false, ['verify']);
    return await crypto.subtle.verify('RSASSA-PKCS1-v1_5', key, b64url(sig), new TextEncoder().encode(`${h}.${p}`));
  } catch { return false; }
}

// ---------- Aviso no WhatsApp ----------
async function avisar(env, ped) {
  if (!env.WHATSAPP_PHONE || !env.CALLMEBOT_KEY) return;
  const texto = `Novo pedido na loja TramaNova\n\n${ped.tipo}: ${ped.ideia.slice(0, 300)}${ped.ideia.length > 300 ? '...' : ''}\n\nDe: ${ped.nome}\nContato: ${ped.contato || 'não informado'}\n\nVeja no painel: ${env.PAINEL_URL || 'seu painel de pedidos'}`;
  const url = `https://api.callmebot.com/whatsapp.php?phone=${encodeURIComponent(env.WHATSAPP_PHONE)}&text=${encodeURIComponent(texto)}&apikey=${encodeURIComponent(env.CALLMEBOT_KEY)}`;
  try { await fetch(url); } catch {}
}

export default {
  async fetch(req, env, ctx) {
    const url = new URL(req.url);
    const origin = req.headers.get('Origin') || '';

    // ----- Painel privado -----
    if (url.pathname === '/painel' || url.pathname.startsWith('/painel/')) {
      if (!(await acessoValido(req, env))) return new Response('Acesso restrito.', { status: 403 });
      const seg = { 'Cache-Control': 'no-store', 'X-Frame-Options': 'DENY' };
      if (url.pathname === '/painel' || url.pathname === '/painel/')
        return new Response(PAINEL, { headers: { 'Content-Type': 'text/html; charset=utf-8', ...seg } });
      if (url.pathname === '/painel/api' && req.method === 'GET') {
        const { results } = await env.DB.prepare('SELECT * FROM pedidos ORDER BY criado_em DESC LIMIT 1000').all();
        return json(results, 200, seg);
      }
      const m = url.pathname.match(/^\/painel\/api\/(\d+)$/);
      if (m && req.method === 'POST') {
        const d = await req.json().catch(() => ({}));
        if (d.status !== undefined && !STATUS.includes(d.status)) return json({ erro: 'status inválido' }, 400, seg);
        await env.DB.prepare('UPDATE pedidos SET status = COALESCE(?1, status), nota = COALESCE(?2, nota) WHERE id = ?3')
          .bind(d.status ?? null, d.nota !== undefined ? corta(d.nota, 2000) : null, Number(m[1])).run();
        return json({ ok: true }, 200, seg);
      }
      if (m && req.method === 'DELETE') {
        await env.DB.prepare('DELETE FROM pedidos WHERE id = ?1').bind(Number(m[1])).run();
        return json({ ok: true }, 200, seg);
      }
      return new Response('Não encontrado', { status: 404 });
    }

    // ----- Recebimento de pedidos do site -----
    const h = cors(origin);
    if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: h });
    if (url.pathname !== '/' || req.method !== 'POST') return new Response('Não encontrado', { status: 404, headers: h });
    if (!ORIGENS.includes(origin)) return new Response('Origem não permitida', { status: 403, headers: h });

    const d = await req.json().catch(() => null);
    if (!d) return json({ erro: 'dados inválidos' }, 400, h);
    if (d.site) return json({ ok: true }, 200, h); // campo-isca: robôs preenchem, pessoas não

    const ped = { nome: corta(d.nome, 80), tipo: corta(d.tipo, 20) || 'Aplicativo', ideia: corta(d.ideia, 3000), contato: corta(d.contato, 120) };
    if (!ped.nome || !ped.ideia) return json({ erro: 'preencha nome e ideia' }, 400, h);

    await env.DB.prepare('INSERT INTO pedidos (nome, tipo, ideia, contato) VALUES (?1, ?2, ?3, ?4)')
      .bind(ped.nome, ped.tipo, ped.ideia, ped.contato).run();
    ctx.waitUntil(avisar(env, ped));
    return json({ ok: true }, 200, h);
  }
};
