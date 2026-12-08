// Target of jest.config.ts moduleNameMapper for *.css|less|sass|scss imports.
// The mapping existed without this file, so any component importing CSS
// (e.g. fleet-map.tsx → maplibre-gl.css) could not be loaded in a test.
const styleMock = {};
export default styleMock;
