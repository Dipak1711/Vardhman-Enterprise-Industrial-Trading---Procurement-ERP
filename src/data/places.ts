/** Country → state → city lists for the linked address dropdowns. "Other" covers places not listed. */
const list = (s: string) => [...s.split(', '), 'Other']

const PLACES: Record<string, Record<string, string[]>> = {
  India: {
    'Andhra Pradesh': list('Guntur, Kurnool, Nellore, Tirupati, Vijayawada, Visakhapatnam'),
    'Arunachal Pradesh': list('Itanagar, Naharlagun'),
    Assam: list('Dibrugarh, Guwahati, Jorhat, Silchar'),
    Bihar: list('Bhagalpur, Gaya, Muzaffarpur, Patna'),
    Chandigarh: list('Chandigarh'),
    Chhattisgarh: list('Bhilai, Bilaspur, Korba, Raipur'),
    'Dadra and Nagar Haveli and Daman and Diu': list('Daman, Diu, Silvassa'),
    Delhi: list('Delhi, New Delhi'),
    Goa: list('Mapusa, Margao, Panaji, Vasco da Gama'),
    Gujarat: list('Ahmedabad, Anand, Ankleshwar, Bharuch, Bhavnagar, Gandhinagar, Jamnagar, Morbi, Rajkot, Surat, Vadodara, Vapi'),
    Haryana: list('Ambala, Faridabad, Gurugram, Panipat, Sonipat'),
    'Himachal Pradesh': list('Baddi, Mandi, Shimla, Solan'),
    'Jammu and Kashmir': list('Jammu, Srinagar'),
    Jharkhand: list('Bokaro, Dhanbad, Jamshedpur, Ranchi'),
    Karnataka: list('Belagavi, Bengaluru, Hubballi, Mangaluru, Mysuru'),
    Kerala: list('Kochi, Kozhikode, Thiruvananthapuram, Thrissur'),
    Ladakh: list('Kargil, Leh'),
    Lakshadweep: list('Kavaratti'),
    'Madhya Pradesh': list('Bhopal, Gwalior, Indore, Jabalpur, Satna, Ujjain'),
    Maharashtra: list('Aurangabad, Bhiwandi, Bhosari, Jalna, Kolhapur, Mumbai, Nagpur, Nashik, Navi Mumbai, Pune, Ratnagiri, Solapur, Taloja, Thane'),
    Manipur: list('Imphal'),
    Meghalaya: list('Shillong'),
    Mizoram: list('Aizawl'),
    Nagaland: list('Dimapur, Kohima'),
    Odisha: list('Bhubaneswar, Cuttack, Rourkela, Sambalpur'),
    Puducherry: list('Karaikal, Puducherry'),
    Punjab: list('Amritsar, Jalandhar, Ludhiana, Mohali, Patiala'),
    Rajasthan: list('Ajmer, Bhiwadi, Jaipur, Jodhpur, Kota, Udaipur'),
    Sikkim: list('Gangtok'),
    'Tamil Nadu': list('Chennai, Coimbatore, Hosur, Madurai, Salem, Tiruchirappalli'),
    Telangana: list('Hyderabad, Karimnagar, Secunderabad, Warangal'),
    Tripura: list('Agartala'),
    'Uttar Pradesh': list('Agra, Ghaziabad, Kanpur, Lucknow, Noida, Prayagraj, Varanasi'),
    Uttarakhand: list('Dehradun, Haridwar, Rudrapur'),
    'West Bengal': list('Asansol, Durgapur, Haldia, Howrah, Kolkata, Siliguri'),
  },
  'United Arab Emirates': { 'Abu Dhabi': list('Abu Dhabi, Al Ain'), Dubai: list('Dubai, Jebel Ali'), Sharjah: list('Sharjah'), Ajman: list('Ajman'), 'Ras Al Khaimah': list('Ras Al Khaimah') },
  'Saudi Arabia': { Riyadh: list('Riyadh'), Makkah: list('Jeddah, Makkah'), 'Eastern Province': list('Dammam, Jubail, Khobar') },
  Oman: { Muscat: list('Muscat'), Dhofar: list('Salalah'), 'Al Batinah': list('Sohar') },
  China: { Guangdong: list('Guangzhou, Shenzhen'), Shanghai: list('Shanghai'), Zhejiang: list('Hangzhou, Ningbo'), Jiangsu: list('Nanjing, Suzhou') },
  Germany: { Bavaria: list('Munich, Nuremberg'), Hesse: list('Frankfurt'), 'North Rhine-Westphalia': list('Cologne, Dusseldorf'), 'Baden-Wurttemberg': list('Mannheim, Stuttgart') },
  Italy: { Lombardy: list('Bergamo, Milan'), Lazio: list('Rome'), 'Emilia-Romagna': list('Bologna, Modena') },
  Japan: { Tokyo: list('Tokyo'), Osaka: list('Osaka'), Aichi: list('Nagoya') },
  Singapore: { Singapore: list('Singapore') },
  'United Kingdom': { England: list('Birmingham, London, Manchester'), Scotland: list('Edinburgh, Glasgow'), Wales: list('Cardiff') },
  'United States': { California: list('Los Angeles, San Francisco'), Texas: list('Dallas, Houston'), 'New York': list('Buffalo, New York City'), Illinois: list('Chicago') },
  Other: { Other: ['Other'] },
}

export const COUNTRIES = Object.keys(PLACES)
export const statesOf = (country: string) => Object.keys(PLACES[country] || {})
export const citiesOf = (country: string, state: string) => PLACES[country]?.[state] || []
/** The state a listed city belongs to, or '' when the city is not listed. */
export const stateOfCity = (country: string, city: string) => city === 'Other' ? '' : statesOf(country).find((s) => citiesOf(country, s).includes(city)) || ''
/** Puts a record whose city sits under the wrong state back under the right one. */
export const placed = <T extends { country?: string; state?: string; city?: string }>(r: T): T => ({ ...r, state: stateOfCity(r.country || '', r.city || '') || r.state })
