import axios from 'axios';

const TAP_BASE = 'https://exoplanetarchive.ipac.caltech.edu/TAP/sync';
const TIMEOUT = 20000;

export async function fetchExoplanets(limit = 200) {
  const query = [
    'SELECT',
    'pl_name,hostname,disc_year,pl_rade,pl_bmasse,pl_orbper,sy_dist',
    'FROM ps',
    'WHERE disc_year IS NOT NULL',
    'ORDER BY disc_year DESC',
    `LIMIT ${limit}`,
  ].join(' ');

  const res = await axios.get(TAP_BASE, {
    params: { query, format: 'json' },
    timeout: TIMEOUT,
  });

  return Array.isArray(res.data) ? res.data : [];
}

export async function fetchExoplanetByName(name) {
  const query = `SELECT pl_name,hostname,disc_year,pl_rade,pl_bmasse,pl_orbper,sy_dist FROM ps WHERE pl_name='${name.replace(/'/g, "''")}'`;
  const res = await axios.get(TAP_BASE, {
    params: { query, format: 'json' },
    timeout: TIMEOUT,
  });
  const data = Array.isArray(res.data) ? res.data : [];
  return data[0] || null;
}
