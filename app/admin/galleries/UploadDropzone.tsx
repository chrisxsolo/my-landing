"use client";
import { useRef, useState } from "react";
import { uploadStore } from "@/lib/galleries/client/uploadStore";
import { s } from "./ui";
export default function UploadDropzone({ galleryId }: { galleryId: string }) {
  const [drag, setDrag] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  const folder = useRef<HTMLInputElement>(null);
  const addFiles = (files: FileList) =>
    uploadStore.enqueue(galleryId, Array.from(files));
  return (
    <div
      className={s.drop}
      data-drag={drag}
      onDragOver={(e) => {
        if (e.dataTransfer.types.includes("Files")) {
          e.preventDefault();
          setDrag(true);
        }
      }}
      onDragLeave={() => setDrag(false)}
      onDrop={(e) => {
        e.preventDefault();
        setDrag(false);
        if (e.dataTransfer.files.length) addFiles(e.dataTransfer.files);
      }}
    >
      <p style={{ fontSize: 17, marginBottom: 5 }}>
        Bring their story into focus
      </p>
      <p className={`${s.muted} ${s.small}`}>
        Drop photographs here · JPEG, PNG, WebP
      </p>
      <p className={`${s.muted} ${s.small}`} style={{ marginTop: 8 }}>
        Using Dropbox or iCloud? Download the photographs to this computer
        first and wait until they are available offline.
      </p>
      <div
        className={s.actions}
        style={{ justifyContent: "center", marginTop: 17 }}
      >
        <button
          className={`${s.button} ${s.primary}`}
          onClick={() => input.current?.click()}
        >
          Upload photos
        </button>
        <button className={s.button} onClick={() => folder.current?.click()}>
          Choose folder
        </button>
      </div>
      <input
        ref={input}
        type="file"
        multiple
        accept="image/jpeg,image/png,image/webp"
        hidden
        onChange={(e) => {
          if (e.target.files) addFiles(e.target.files);
          e.target.value = "";
        }}
      />
      <input
        ref={folder}
        type="file"
        multiple
        {...{ webkitdirectory: "" }}
        hidden
        onChange={(e) => {
          if (e.target.files) addFiles(e.target.files);
          e.target.value = "";
        }}
      />
    </div>
  );
}
