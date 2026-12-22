# stl-repair

🛠️ Fix broken STL files so your slicer prints every layer, entirely in your browser. Drop, repair, download.

**[Try it live →](https://stl-repair.ras.sh)**

## Features

- Stitches surfaces that were exported as separate sheets with their edges almost touching, instead of capping each one
- Welds duplicate vertices, splits non-manifold vertices, fills every hole, removes degenerate and duplicate faces, and orients normals outward
- Rebuilds the triangles where three or more meet on one edge, such as where a loose part touches the body, so slicers like Bambu Studio and PrusaSlicer find no open edges
- Slices the model with the same contour-closing rules as those slicers to find what they would leave out of each layer, and shows it in the 3D preview with open edges and problem faces
- Before-and-after report counting broken layers and open edges the way those slicers do
- Reads binary and ASCII STL, OBJ, PLY, and OFF; exports STL, OBJ, or PLY

## Tech Stack

Built with [TanStack Start](https://tanstack.com/start) and powered by [meshfix-wasm](https://github.com/anthonygreco/meshfix-wasm), which compiles the [PMP Library](https://www.pmp-library.org/) to WebAssembly and runs it in a Web Worker. The preview uses [three.js](https://threejs.org/).

## Development

See [CONTRIBUTING.md](CONTRIBUTING.md) for setup and guidelines.

## License

MIT License - see the [LICENSE](LICENSE) file for details.
