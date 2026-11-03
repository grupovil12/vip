import { randomUUID } from "node:crypto";

const jsonResponse = (body, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Cache-Control": "no-store"
    }
  });

export default async (request) => {
  if (request.method !== "POST") {
    return jsonResponse({ error: "Método não permitido." }, 405);
  }

  const apiKey = process.env.PAGUEZY_API_KEY;
  const apiSecret = process.env.PAGUEZY_API_SECRET;

  if (!apiKey || !apiSecret) {
    console.error("Variáveis PAGUEZY_API_KEY/PAGUEZY_API_SECRET não configuradas.");
    return jsonResponse({ error: "Integração Pix não configurada." }, 500);
  }

  // Valor fixo no servidor: o navegador não pode alterar o preço.
  const payload = {
    amount: 1500,
    payment_method: "pix",
    external_reference: `grupo-vip-${randomUUID()}`
  };

  try {
    const apiResponse = await fetch("https://paguezy.com/api/v1/payments", {
      method: "POST",
      headers: {
        "X-Api-Key": apiKey,
        "X-Api-Secret": apiSecret,
        "Content-Type": "application/json"
      },
      body: JSON.stringify(payload),
      signal: AbortSignal.timeout(20000)
    });

    const responseText = await apiResponse.text();
    let result;

    try {
      result = responseText ? JSON.parse(responseText) : {};
    } catch {
      console.error("A Paguezy retornou uma resposta que não é JSON.");
      return jsonResponse({ error: "Resposta inválida do provedor Pix." }, 502);
    }

    if (!apiResponse.ok) {
      // Não devolve ao navegador detalhes internos ou credenciais.
      console.error("Paguezy recusou a criação da cobrança. HTTP:", apiResponse.status);
      return jsonResponse({ error: "A Paguezy não conseguiu criar a cobrança. Tente novamente." }, 502);
    }

    // Campo confirmado na documentação enviada: pix_copy_paste.
    const pixCopiaECola = result.pix_copy_paste;
    const paymentUrl = result.payment_url;

    if (typeof pixCopiaECola !== "string" || !pixCopiaECola.trim()) {
      console.error("Resposta da Paguezy sem pix_copy_paste.");
      return jsonResponse({ error: "A cobrança foi criada, mas a resposta não trouxe o código Pix." }, 502);
    }

    return jsonResponse({
      success: true,
      pixCopiaECola,
      paymentUrl: typeof paymentUrl === "string" ? paymentUrl : null,
      transactionId: result.id ?? null,
      status: result.status ?? "pending"
    });

  } catch (error) {
    console.error("Falha na comunicação com a Paguezy:", error?.name || "Erro");
    return jsonResponse({ error: "Não foi possível conectar à Paguezy. Tente novamente." }, 502);
  }
};
