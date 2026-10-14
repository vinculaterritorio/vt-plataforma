const Y = require("../apps/api/node_modules/yaml");
const fs = require("fs");
const t = fs.readFileSync(__dirname + "/base.yaml", "utf8");
const d = Y.parseDocument(t);
fs.writeFileSync(__dirname + "/rt.yaml", d.toString({ lineWidth: 0 }));
