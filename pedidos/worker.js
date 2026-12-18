// Cloudflare Worker que recebe os pedidos do formulário do site
// e envia para o WhatsApp do dono pelo CallMeBot.
// O número e a chave ficam guardados como segredos no Cloudflare,
// então nunca aparecem no site.
//
// Segredos (Cloudflare > Workers > este worker > Settings > Variables and Secrets):
//   WHATSAPP_PHONE  -> seu número com código do país, ex.: 5511999999999
//   CALLMEBOT_KEY   -> a apikey que o CallMeBot te enviou

const ORIGENS = ['https://tramanovaapps.com.br', 'https://www.tramanovaapps.com.br', 'https://chagaslins19-max.github.io'];

const cors = origin => ({
  'Access-Control-Allow-Origin': ORIGENS.includes(origin) ? origin : ORIGENS[0],
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type',
  'Vary': 'Origin'
});

const corta = (v, n) => String(v || '').trim().slice(0, n);

export default {
  async fetch(req, env) {
    const origin = req.headers.get('Origin') || '';
    const h = cors(origin);
    if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: h });
    if (req.method !== 'POST') return new Response('Método não permitido', { status: 405, headers: h });
    if (!ORIGENS.includes(origin)) return new Response('Origem não permitida', { status: 403, headers: h });

    let d;
    try { d = await req.json(); } catch { return new Response('Dados inválidos', { status: 400, headers: h }); }
    if (d.site) return new Response('ok', { headers: h }); // campo-isca contra robôs

    const nome = corta(d.nome, 80), tipo = corta(d.tipo, 20), ideia = corta(d.ideia, 1500), contato = corta(d.contato, 120);
    if (!nome || !ideia) return new Response('Preencha nome e ideia', { status: 400, headers: h });

    const texto = `Novo pedido na loja TramaNova\n\nTipo: ${tipo}\nNome: ${nome}\nContato: ${contato || 'não informado'}\n\n${ideia}`;
    const url = `https://api.callmebot.com/whatsapp.php?phone=${encodeURIComponent(env.WHATSAPP_PHONE)}&text=${encodeURIComponent(texto)}&apikey=${encodeURIComponent(env.CALLMEBOT_KEY)}`;
    const r = await fetch(url);
    return new Response(r.ok ? 'ok' : 'falhou', { status: r.ok ? 200 : 502, headers: h });
  }
};
