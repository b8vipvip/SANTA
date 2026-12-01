import {getWorldSeed,validateWorldSeed} from "./catalog.js";
import {validateMapAssets} from "./maps.js";
const world=validateWorldSeed(getWorldSeed()),maps=validateMapAssets();
console.log(JSON.stringify({world,maps},null,2));
if(!world.valid||!maps.valid)process.exitCode=1;
