// Expo's Metro bundler walks the whole project root. The Next.js API lives in
// api/ with its own node_modules, and bundling or watching it does nothing but
// slow startup and produce spurious resolution errors.
const path = require('node:path');
const { getDefaultConfig } = require('expo/metro-config');

const config = getDefaultConfig(__dirname);

const api = path.resolve(__dirname, 'api');
config.resolver.blockList = [new RegExp(`^${api.replace(/[\/]/g, '[\\/]')}[\\/].*`)];
config.watchFolders = [__dirname];

module.exports = config;
