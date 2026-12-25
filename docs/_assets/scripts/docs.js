"use strict";
// Diplodoc 4 reads this preference before mounting its theme provider.
try {
  if (!sessionStorage.getItem("theme")) sessionStorage.setItem("theme", "dark");
} catch {
  /* The documentation remains readable if browser storage is unavailable. */
}
