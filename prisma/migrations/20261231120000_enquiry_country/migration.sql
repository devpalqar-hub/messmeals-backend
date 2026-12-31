-- The admin contact form collects a country instead of a district.
-- `district` is kept so earlier enquiries are not lost.
ALTER TABLE `Enquiry` ADD COLUMN `country` VARCHAR(191) NULL;
