const path = require("node:path");

const devHost = "localhost";
const devPort = 8080;

module.exports = (_, { mode } = {}) => ({
  target: ["web", "es2015"],
  entry: mode === "development" ? ["./debug-style.js", "./src/eval.ts"] : "./src/eval.ts",
  devtool: false,
  output: {
    path: path.resolve(__dirname, "out"),
    filename: "bundle.js",
    publicPath: "/",
  },
  resolve: {
    extensions: [".ts", "..."],
  },
  module: {
    rules: [
      {
        test: /\.ts$/,
        exclude: /node_modules/,
        use: "ts-loader",
      },
      {
        test: /[\\/]debug\.css$/,
        type: "asset/resource",
        generator: {
          filename: "debug.css",
          publicPath: `http://${devHost}:${devPort}/`,
        },
      },
    ],
  },
  devServer: {
    allowedHosts: "all",
    host: devHost,
    port: devPort,
    headers: {
      "Access-Control-Allow-Origin": "https://isaac.huijiwiki.com",
      "Access-Control-Allow-Methods": "GET, POST, PUT, DELETE, PATCH, OPTIONS",
      "Access-Control-Allow-Headers": "X-Requested-With, content-type, Authorization",
    }
  },
});
