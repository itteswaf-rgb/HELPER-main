const [major, minor] = process.versions.node.split('.').map(Number);
if (major < 22 || (major === 22 && minor < 13)) {
  console.error('HELPER requires Node.js 22.13.0 or newer. Current version: ' + process.version);
  process.exit(1);
}
console.log('Node.js ' + process.version + ' is ready for HELPER.');
