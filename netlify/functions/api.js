const APPS_SCRIPT_URL = process.env.APPS_SCRIPT_URL || "https://script.google.com/macros/s/AKfycbxdjd5ovE9pSgRPd-2gwIttnehkowOS5ymN0XR7xjIKu9jEivGtbKQNITFtRxYaJZUL/exec";
const API_TOKEN = process.env.API_TOKEN || "RFZGES-2026-3TERM-7X9M4K2P";

exports.handler = async function (event) {
  try {
    if (event.httpMethod === "GET") {
      const response = await fetch(APPS_SCRIPT_URL);
      const text = await response.text();
      return {
        statusCode: response.status,
        headers: { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" },
        body: text
      };
    }

    if (event.httpMethod !== "POST") {
      return {
        statusCode: 405,
        headers: { "Content-Type": "application/json; charset=utf-8" },
        body: JSON.stringify({ success: false, error: "Method not allowed." })
      };
    }

    const incoming = event.body ? JSON.parse(event.body) : {};
    const outgoing = {
      token: API_TOKEN,
      sessionToken: incoming.sessionToken || "",
      action: incoming.action,
      data: incoming.data || {}
    };

    const response = await fetch(APPS_SCRIPT_URL, {
      method: "POST",
      headers: { "Content-Type": "text/plain;charset=utf-8" },
      body: JSON.stringify(outgoing)
    });

    const text = await response.text();
    return {
      statusCode: response.status,
      headers: { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" },
      body: text
    };
  } catch (error) {
    return {
      statusCode: 500,
      headers: { "Content-Type": "application/json; charset=utf-8" },
      body: JSON.stringify({ success: false, error: error && error.message ? error.message : String(error) })
    };
  }
};
