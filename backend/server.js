/** Local / long-running entry point. On Vercel the same app is served by /api/index.js. */
require('dotenv').config();
const config = require('./src/config');
const app = require('./src/app');

config.assertReady();
const port = Number(process.env.PORT || 5000);
app.listen(port, () => console.log(`AirEyes API listening on :${port} (${config.isProd ? "production" : "development"})`));
