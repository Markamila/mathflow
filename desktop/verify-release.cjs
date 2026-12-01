'use strict';
// Offline pre-publication verification using only the existing public trust key.
const fs = require('node:fs/promises');
const path = require('node:path');
const {names, verifyEnvelope, verifyFile} = require('./updates.cjs');

async function verifyRelease(folder, version, publicKey) {
  const {installer, manifest} = names(version);
  const manifestPath = path.join(folder, manifest);
  const hashPath = path.join(folder, installer + '.sha256');
  if ((await fs.stat(manifestPath)).size > 32768 || (await fs.stat(hashPath)).size > 1024) {
    throw Error('Release metadata too large');
  }
  const signed = verifyEnvelope(JSON.parse(await fs.readFile(manifestPath, 'utf8')), publicKey, version);
  const checksum = (await fs.readFile(hashPath, 'utf8')).trim();
  if (checksum !== `${signed.sha256}  ${installer}`) throw Error('SHA-256 sidecar mismatch');
  const executable = path.join(folder, installer);
  if (!(await fs.stat(executable)).isFile()) throw Error('Installer is not a file');
  await verifyFile(executable, signed);
  return signed;
}

if (require.main === module) {
  (async () => {
    const {version} = require('./package.json');
    const {publicKey} = JSON.parse(await fs.readFile(path.join(__dirname, 'update-trust.json'), 'utf8'));
    const result = await verifyRelease(path.join(__dirname, 'release'), version, publicKey);
    console.log(`Verified ${result.filename}: ${result.size} bytes`);
    console.log(`SHA-256: ${result.sha256}`);
    console.log('Release signature, version, size and SHA-256 sidecar match.');
  })().catch(error => {console.error(error.message); process.exitCode = 1;});
}
module.exports = {verifyRelease};
