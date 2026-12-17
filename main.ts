// Platform entrypoint shim: the validator itself lives in main.mjs,
// which is also the file the competition's sample check runs directly.
// Importing it runs the whole program (input discovery included).
import "./main.mjs";
