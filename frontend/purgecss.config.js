module.exports = {
  // this needs to be specified in a config file
  // because the CLI does not handle multiple globs correctly
  content: ["ts/**/*.ts", "../backend/templates/*.html"],
  safelist: [
    "collapsing", // menu transition
    "modal-backdrop", // dimmed background behind modals
    "modal-open", // scrollable modals
    "ripple", // dynamically created click feedback
    "rippleEffect", // dynamically created click feedback
    "showing", // Bootstrap component transitions
  ],
};
