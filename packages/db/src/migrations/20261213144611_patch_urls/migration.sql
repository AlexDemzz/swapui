-- cover_width and cover_height were already dropped by 20261213121157_drop_cover_size; this snapshot catches up with it.
ALTER TABLE `frontend` ADD `patch_urls` text;
