const db = require('./config/db');

(async () => {
  const info = await db.raw('SELECT current_database() AS db, current_user AS usr');
  console.log(info.rows[0]);
  const dbs = await db.raw('SELECT datname FROM pg_database WHERE datistemplate = false ORDER BY datname');
  console.log(dbs.rows.map((r) => r.datname).join('\n'));
  process.exit(0);
})().catch((e) => {
  console.error(e.message);
  process.exit(1);
});
