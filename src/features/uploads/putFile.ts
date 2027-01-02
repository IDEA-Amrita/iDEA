/**
 * Sends a file to its upload link and returns whether it arrived.
 * `XMLHttpRequest` is used because `fetch` does not report progress.
 */
export function putFile(
  link: {
    readonly uploadUrl: string;
    readonly headers: Readonly<Record<string, string>>;
  },
  file: File,
  signal: AbortSignal,
  onProgress: (progress: number) => void,
): Promise<boolean> {
  return new Promise((resolve) => {
    if (signal.aborted) {
      resolve(false);
      return;
    }
    const request = new XMLHttpRequest();
    request.open("PUT", link.uploadUrl);
    for (const [name, value] of Object.entries(link.headers)) {
      request.setRequestHeader(name, value);
    }
    request.upload.onprogress = (event) => {
      if (event.lengthComputable) onProgress(event.loaded / event.total);
    };
    // Runs after success, failure and abort.
    request.onloadend = () => {
      resolve(request.status >= 200 && request.status < 300);
    };
    signal.addEventListener("abort", () => {
      request.abort();
    });
    request.send(file);
  });
}
