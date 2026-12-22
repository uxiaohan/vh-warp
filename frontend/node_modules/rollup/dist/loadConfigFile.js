/*
  @license
	Rollup.js v4.71.1
	Tue, 15 Dec 2026 13:00:35 GMT - commit d9deae0e4d744689a0f5c3c2be97ca98ce823871

	https://github.com/rollup/rollup

	Released under the MIT License.
*/
'use strict';

Object.defineProperty(exports, Symbol.toStringTag, { value: 'Module' });

const setEnvironment = require('./shared/setEnvironment.js');
require('node:crypto');
require('node:fs/promises');
require('node:module');
require('node:path');
require('node:process');
require('node:url');
require('./shared/rollup.js');
require('./shared/parseAst.js');
require('./native.js');
require('path');
require('node:perf_hooks');
require('./getLogFilter.js');

const loadConfigFile = async (fileName, commandOptions = {}, watchMode = false) => {
    setEnvironment.setEnvironment(commandOptions.environment);
    return setEnvironment.loadConfigFile(fileName, commandOptions, watchMode);
};

exports.loadConfigFile = loadConfigFile;
//# sourceMappingURL=loadConfigFile.js.map
