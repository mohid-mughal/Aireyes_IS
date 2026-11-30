import axios from "axios";
import { API_BASE as API_ROOT } from './config.js';

const API_BASE = `${API_ROOT}/api/history`;

export async function getHistoryForCity(city) {
  const response = await axios.get(`${API_BASE}/city?city=${city}`);
  return response.data;
}

export async function getAllCitiesHistory() {
  const cities = [
    "Karachi",
    "Lahore",
    "Islamabad",
    "Rawalpindi",
    "Peshawar",
    "Quetta",
    "Faisalabad",
    "Multan",
  ];

  const allData = {};

  for (const city of cities) {
    allData[city] = await getHistoryForCity(city);
  }

  return allData;
}
