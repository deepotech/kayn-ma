// Path alias registration for sucrase-node test runner
// Registers @/* -> src/* so that imports like '@/lib/db' resolve correctly
// outside the Next.js compilation context.
const tsConfigPaths = require('tsconfig-paths');
const path = require('path');

tsConfigPaths.register({
    baseUrl: path.resolve(__dirname, '..'),
    paths: {
        '@/*': ['src/*']
    }
});
