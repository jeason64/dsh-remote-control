/** Host-bound React DOM client, published beside React by the remote boot kernel. */
const D = (globalThis as any).__DSH_RC_REACT_DOM_CLIENT__
if (!D) throw new Error('dsh-remote-control: host React DOM client was not published before the remote app loaded')
export const createRoot = D.createRoot
export const hydrateRoot = D.hydrateRoot
export default D
