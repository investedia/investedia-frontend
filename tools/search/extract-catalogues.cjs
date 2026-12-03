// Evaluate only repository-owned catalogues in a sandbox without network or process access.
const fs = require('node:fs'), vm = require('node:vm');
const root = process.argv[2];
const ctx = {window: {}, URL, location: {href: 'https://local.invalid/'}, document: {currentScript: {src: 'https://local.invalid/assets/projects-data.js'}}};
vm.createContext(ctx);
for (const name of ['learn', 'projects-data']) vm.runInContext(fs.readFileSync(`${root}/assets/js/${name}.js`, 'utf8'), ctx, {timeout: 2000});
const read = f => fs.existsSync(`${root}/${f}`) ? JSON.parse(fs.readFileSync(`${root}/${f}`, 'utf8')) : {};
console.log(JSON.stringify({learn: ctx.window.LEARN, projects: ctx.window.InvProjectsData.invest(read('assets/globe/projects-invest.json')), datacenters: ctx.window.InvProjectsData.datacenters(read('assets/globe/projects-datacenters.json'))}));
