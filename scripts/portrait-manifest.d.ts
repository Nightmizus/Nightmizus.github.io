export declare const SUPPORTED_IMAGE_EXTENSIONS: string[];

export interface PortraitManifest {
  src: string | null;
  maskSrc: string | null;
  iconSrc: string;
}

export declare function resolvePortraitFiles(entries: string[]): {
  imageFile: string | null;
  maskFile: string | null;
};

export declare function buildPortraitManifest(rootDir?: string): PortraitManifest;
export declare function syncPortraitManifest(rootDir?: string): PortraitManifest;
