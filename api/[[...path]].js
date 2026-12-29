const { createApp } = require('../backend/dist/app.js');

const app = createApp();

module.exports = (req, res) => {
  app(req, res);
};
