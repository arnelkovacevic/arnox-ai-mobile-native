// Lični podaci za EAS (vlasnik i ID projekta) dolaze iz okruženja, a ne iz repozitorija.
// Postavi EXPO_OWNER i EAS_PROJECT_ID (npr. u app/.env ili u shellu prije builda).
// Bez njih ostaju placeholder vrijednosti iz app.json.
module.exports = ({ config }) => ({
  ...config,
  owner: process.env.EXPO_OWNER || config.owner,
  extra: {
    ...config.extra,
    eas: {
      ...(config.extra?.eas ?? {}),
      projectId: process.env.EAS_PROJECT_ID || config.extra?.eas?.projectId,
    },
  },
});
