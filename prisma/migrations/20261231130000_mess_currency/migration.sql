-- Optional currency per mess; existing and new messes default to rupees.
ALTER TABLE `Mess` ADD COLUMN `currency` VARCHAR(191) NOT NULL DEFAULT 'INR';
