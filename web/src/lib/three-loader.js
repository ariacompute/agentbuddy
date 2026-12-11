// The only place the 3D chunk is requested. Keeping it behind a module seam lets
// the panel spec hold the import open and reproduce the mount race; production
// still gets the same dynamic import and the same on-demand chunk.
export const loadThree = () => import('three')
