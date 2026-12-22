// just enough of a browser for three's FBXLoader to run in Node
globalThis.document={createElementNS:()=>({addEventListener(){},removeEventListener(){}, set src(v){}}),createElement:()=>({})};globalThis.self=globalThis;globalThis.window=globalThis;
