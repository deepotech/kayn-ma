/**
 * run-tests.js
 * Path alias resolver + test runner for model-landing tests.
 * Patches require() so "@/x" resolves to ".test-out/x"
 */
const Module = require('module');
const path = require('path');

const BASE = path.resolve(__dirname);
const SRC_OUT = path.join(BASE, '.test-out');

const _origResolveFilename = Module._resolveFilename.bind(Module);
Module._resolveFilename = function (request, parent, isMain, options) {
    if (request.startsWith('@/')) {
        const relative = request.slice(2); // strip "@/"
        return _origResolveFilename(path.join(SRC_OUT, relative), parent, isMain, options);
    }
    return _origResolveFilename(request, parent, isMain, options);
};

// Now run the test file
require(path.join(SRC_OUT, 'tests', 'model-landing.test.js'));
