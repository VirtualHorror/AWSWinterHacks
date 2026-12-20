import { App } from "aws-cdk-lib";
import { KohraGuardStack } from "./stack.js";

const app = new App();
new KohraGuardStack(app, "KohraGuard", { env: { region: "ap-south-1" } });
app.synth();
