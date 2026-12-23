const { processListen } = require("../../server");

exports.handler = async (event) => {
  if (event.httpMethod !== "POST") {
    return { statusCode: 405, body: "Method not allowed" };
  }
  let body;
  try {
    body = JSON.parse(event.body || "{}");
  } catch {
    return {
      statusCode: 400,
      headers: { "Content-Type": "application/json; charset=utf-8" },
      body: JSON.stringify({ error: "Invalid JSON" }),
    };
  }
  const result = await processListen(body);
  if (result.json) {
    return {
      statusCode: result.status,
      headers: {
        "Content-Type": "application/json; charset=utf-8",
        "Cache-Control": "no-store",
      },
      body: JSON.stringify(result.json),
    };
  }
  return {
    statusCode: 200,
    headers: {
      "Content-Type": result.mimeType,
      "Cache-Control": "no-store",
    },
    body: result.audioBuffer.toString("base64"),
    isBase64Encoded: true,
  };
};

