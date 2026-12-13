-- Feed images are generated from each frontend's build, never supplied by authors: clear the covers submissions took from their repositories and wait for the generated capture.
UPDATE `submission` SET `cover_url` = NULL, `cover_state` = 'pending';
