// import { collection, getDocs } from "firebase/firestore";
// import { db } from "../firebase.config";

// // 👉 Hàm lấy dữ liệu của 1 collection
// export const fetchCollection = async (collectionName: string) => {
//   const querySnapshot = await getDocs(collection(db, collectionName));
//   return querySnapshot.docs.map((doc) => ({
//     id: doc.id,
//     ...doc.data(),
//   }));
// };

// // 👉 Hàm export ra file .js
// export const downloadJS = (data: any, filename = "firestoreData.js") => {
//   const jsContent = `export const firestoreData = ${JSON.stringify(
//     data,
//     null,
//     2
//   )};`;
//   const blob = new Blob([jsContent], { type: "application/javascript" });
//   const url = URL.createObjectURL(blob);

//   const a = document.createElement("a");
//   a.href = url;
//   a.download = filename;
//   a.click();

//   URL.revokeObjectURL(url);
// };
import { httpsCallable } from "firebase/functions";
import { functions } from "../firebase.config";

interface BackupResponse {
  success: boolean;
  filename: string;
  content: string;
  dateText: string;
  totalCollections: number;
  totalDocuments: number;
}

// Gọi Cloud Function để tạo dữ liệu backup
export const fetchFirestoreBackup = async () => {
  const callable = httpsCallable<
    Record<string, never>,
    BackupResponse
  >(
    functions,
    "backupFirestoreManual",
    {
      timeout: 300000,
    }
  );

  const response = await callable({});

  return response.data;
};

// Tải file JS về thiết bị
export const downloadJS = (
  content: string,
  filename = "firestoreData.js"
) => {
  const blob = new Blob([content], {
    type: "application/javascript;charset=utf-8",
  });

  const url = URL.createObjectURL(blob);

  const a = document.createElement("a");

  a.href = url;
  a.download = filename;
  a.style.display = "none";

  document.body.appendChild(a);

  a.click();

  a.remove();

  setTimeout(() => {
    URL.revokeObjectURL(url);
  }, 1000);
};