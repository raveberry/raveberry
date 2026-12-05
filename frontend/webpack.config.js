const glob = require("glob");
const TerserPlugin = require("terser-webpack-plugin");
//const { BundleAnalyzerPlugin } = require("webpack-bundle-analyzer");

module.exports = {
  entry: glob.sync("./js/**/*.js"),
  devtool: false,
  plugins: [
    //new BundleAnalyzerPlugin(),
  ],
  resolve: {
    preferRelative: true,
  },
  output: {
    filename: "./bundle.js",
  },
  optimization: {
    minimize: true,
    minimizer: [
      new TerserPlugin({
        extractComments: false,
        terserOptions: {
          format: {
            comments: false,
          },
        },
      }),
    ],
  },
};
