-- Source clips up to 2 GB: large camera files are shrunk in the browser and go up in pieces.
update storage.buckets set file_size_limit = 2147483648 where id = 'production-media';
