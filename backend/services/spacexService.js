import axios from 'axios';

const BASE = 'https://api.spacexdata.com/v4';
const TIMEOUT = 12000;

export async function fetchLatestLaunch() {
  const res = await axios.get(`${BASE}/launches/latest`, { timeout: TIMEOUT });
  return res.data;
}

export async function fetchUpcomingLaunches() {
  const res = await axios.get(`${BASE}/launches/upcoming`, { timeout: TIMEOUT });
  return Array.isArray(res.data) ? res.data : [];
}

export async function fetchRecentLaunches(limit = 20) {
  const res = await axios.post(
    `${BASE}/launches/query`,
    {
      query: { upcoming: false },
      options: {
        sort: { date_utc: 'desc' },
        limit,
        populate: ['rocket'],
      },
    },
    { timeout: TIMEOUT }
  );
  return res.data?.docs || [];
}

export async function fetchRockets() {
  const res = await axios.get(`${BASE}/rockets`, { timeout: TIMEOUT });
  return Array.isArray(res.data) ? res.data : [];
}
