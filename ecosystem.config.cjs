module.exports = {
  apps: [
    {
      name: 'seo-collect',
      cwd: __dirname,
      script: 'collectors/daily.mjs',
      autorestart: false,
      cron_restart: '0 6 * * *', // daily 06:00 — GSC rankings + index inspection
      out_file: 'data/collect.log',
      error_file: 'data/collect-error.log',
      time: true,
    },
    {
      name: 'seo-weekly',
      cwd: __dirname,
      script: 'collectors/weekly.mjs',
      autorestart: false,
      cron_restart: '0 7 * * 1', // Mondays 07:00 — crawl + PSI + questions + GEO + audit
      out_file: 'data/weekly.log',
      error_file: 'data/weekly-error.log',
      time: true,
    },
    {
      name: 'seo-dashboard',
      cwd: __dirname,
      script: 'dashboard/server.mjs',
      autorestart: true, // always-on local dashboard at http://localhost:3005
      out_file: 'data/dashboard.log',
      error_file: 'data/dashboard-error.log',
      time: true,
    },
  ],
};
