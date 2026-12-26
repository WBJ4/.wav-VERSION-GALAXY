const fs = require('fs');
const files = fs.readdirSync('audio')
  .filter(f => /\.(wav|mp3|ogg)$/i.test(f))
  .sort();
fs.writeFileSync('manifest.json', JSON.stringify(files, null, 2));
console.log('Found ' + files.length + ' files');
