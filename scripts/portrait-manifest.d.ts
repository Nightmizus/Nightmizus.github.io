export declare const SUPPORTED_IMAGE_EXTENSIONS: string[];
export declare const INLINE_PORTRAIT_SIZE: number;

export interface PortraitManifest {
  src: string | null;
  maskSrc: string | null;
  iconSrc: string;
  inlineSrc?: string | null;
}

export declare function resolvePortraitFiles(entries: string[]): {
  imageFile: string | null;
  maskFile: string | null;
};

export declare function buildInlinePortraitData(
  imagePath: string | null,
  maskPath?: string | null,
  size?: number,
): Promise<string | null>;

export declare function buildPortraitManifest(rootDir?: string): PortraitManifest;
export declare function syncPortraitManifest(rootDir?: string): PortraitManifest;
export declare function syncPortraitManifestAsync(rootDir?: string): Promise<PortraitManifest>;
