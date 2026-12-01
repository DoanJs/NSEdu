import localforage from "localforage";

localforage.config({
  name: "NSEdu",
  storeName: "cacheStore",
});

export default localforage;
