// Runs the whole app on sample data, in its own settings folder.
process.env.COMMANDER_DEMO = '1';
process.env.COMMANDER_HOME = require('node:path').join(require('node:os').tmpdir(), 'commander-demo');
require('../src/main/main.js');
