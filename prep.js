// copie l'adresse et la clé du serveur du groupe (package.json de Flonix PC) dans l'appli
const fs = require('fs');
const lobby = require('../package.json').flonix.lobby;
fs.writeFileSync(__dirname + '/www/config.js', '// généré par prep.js\nwindow.FLONIX_CFG = ' + JSON.stringify({ url: lobby.url, key: lobby.key }) + ';\n');
console.log('config.js prêt');
