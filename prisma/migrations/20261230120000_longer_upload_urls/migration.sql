-- S3 URLs and object keys can exceed VARCHAR(191).
ALTER TABLE `Mess` MODIFY `icon` TEXT NULL;
ALTER TABLE `business_brandings` MODIFY `logoKey` TEXT NULL, MODIFY `coverKey` TEXT NULL;
ALTER TABLE `branding_gallery` MODIFY `s3Key` TEXT NULL;
