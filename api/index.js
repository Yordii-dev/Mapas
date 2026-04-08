/**
 * Entrada serverless en Vercel (ver vercel.json → rewrites a /api).
 * serverless-http adapta Express al modelo req/res de funciones serverless.
 */
const serverless = require("serverless-http");
const app = require("../server");

module.exports = serverless(app);
