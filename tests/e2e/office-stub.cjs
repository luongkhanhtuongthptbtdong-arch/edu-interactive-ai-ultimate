/** Bộ giả lập Office.js (thay cho https://appsforoffice.microsoft.com/lib/1/hosted/office.js). */
const officeStub = (caps) => `
window.__calls = [];
window.__slides = [{ shapes: [] }];
var CAPS = ${JSON.stringify(caps)};
function rec(c) { window.__calls.push(c); }
window.Office = {
  HostType: { PowerPoint: 'PowerPoint' },
  CoercionType: { Image: 'image', XmlSvg: 'xmlSvg', Text: 'text' },
  AsyncResultStatus: { Succeeded: 'succeeded', Failed: 'failed' },
  GoToType: { Index: 'index' },
  onReady: function () { return Promise.resolve({ host: 'PowerPoint', platform: 'PC' }); },
  context: {
    requirements: { isSetSupported: function (n, v) { return !!CAPS[n] && parseFloat(CAPS[n]) >= parseFloat(v); } },
    document: {
      setSelectedDataAsync: function (data, opts, cb) { rec({ api: 'setSelectedDataAsync', coercionType: opts.coercionType, size: [opts.imageWidth, opts.imageHeight], data: data }); cb({ status: 'succeeded' }); },
      goToByIdAsync: function (id, type, cb) { rec({ api: 'goToByIdAsync', id: id, type: type }); cb({ status: 'succeeded' }); }
    }
  }
};
window.PowerPoint = {
  run: function (fn) {
    var items = window.__slides;
    var ctx = { presentation: { slides: {
      add: function () { items.push({ shapes: [] }); rec({ api: 'slides.add' }); },
      load: function () {},
      get items() { return items.map(function (s) { return { shapes: { addTextBox: function (text, o) { var sh = { text: text, o: o, textFrame: { textRange: { font: {} } } }; s.shapes.push(sh); rec({ api: 'addTextBox', text: text }); return sh; } } }; }); }
    } }, sync: function () { return Promise.resolve(); } };
    return fn(ctx);
  }
};
`;

module.exports = { officeStub };
