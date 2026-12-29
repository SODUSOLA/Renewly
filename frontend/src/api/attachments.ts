// Calls for document photos.
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { prepareImage } from "../lib/images";
import { api } from "./client";
import type { Attachment } from "./types";

const key = (documentId: string) => ["documents", documentId, "attachments"] as const;

// Shrinks and uploads one photo.
export async function uploadPhoto(documentId: string, file: File): Promise<Attachment> {
  const form = new FormData();
  form.append("file", await prepareImage(file), file.name);
  return api<Attachment>(`/documents/${documentId}/attachments`, { method: "POST", body: form });
}

export function useAttachments(documentId: string) {
  return useQuery({ queryKey: key(documentId), queryFn: () => api<Attachment[]>(`/documents/${documentId}/attachments`) });
}

// The image itself. It needs the login token, so it can't simply be an <img src="...">.
export function useAttachmentFile(documentId: string, id: string) {
  return useQuery({
    queryKey: [...key(documentId), id, "file"],
    queryFn: () => api<Blob>(`/documents/${documentId}/attachments/${id}/file`, { as: "blob" }),
    staleTime: Infinity,
  });
}

export function useUploadPhoto(documentId: string) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (file: File) => uploadPhoto(documentId, file),
    onSettled: () => client.invalidateQueries({ queryKey: key(documentId), exact: true }),
  });
}

export function useDeletePhoto(documentId: string) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => api<void>(`/documents/${documentId}/attachments/${id}`, { method: "DELETE" }),
    onSuccess: () => client.invalidateQueries({ queryKey: key(documentId), exact: true }),
  });
}
