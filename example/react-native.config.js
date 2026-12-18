// Autolinks the package from the repo root (one directory up).
const path = require('path');

module.exports = {
  project: {
    ios: {sourceDir: './ios'},
  },
  dependencies: {
    'sns-react-native': {root: path.join(__dirname, '..')},
  },
};
