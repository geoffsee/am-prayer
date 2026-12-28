import { bumpMessage, bumpPackageVersion } from "./bump-version.ts";

console.log(bumpMessage(await bumpPackageVersion()));
