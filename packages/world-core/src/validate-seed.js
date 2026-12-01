import {getWorldSeed,validateWorldSeed} from "./catalog.js";
const result=validateWorldSeed(getWorldSeed());console.log(JSON.stringify(result,null,2));if(!result.valid)process.exitCode=1;
