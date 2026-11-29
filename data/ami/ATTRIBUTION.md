# AMI data attribution

The files in `rttm/` are speaker-turn references for the AMI Meeting Corpus.

- Corpus: AMI Meeting Corpus, J. Carletta et al., "The AMI meeting corpus: A pre-announcement", MLMI 2005. Annotations licensed CC BY 4.0. https://groups.inf.ed.ac.uk/ami/corpus/
- Reference files: the diarization setup by the BUT Speech@FIT group, which derives speaker turns directly from the AMI manual annotations, version 1.6.2 (words only, adjacent words of one speaker merged, pauses never merged). Code licensed Apache 2.0. https://github.com/BUTSpeechFIT/AMI-diarization-setup
- Please also cite: F. Landini, J. Profant, M. Diez, L. Burget, "Bayesian HMM clustering of x-vector sequences (VBx) in speaker diarization: theory, implementation and analysis on standard tasks", 2021.

Why this mirror: the corpus host returned HTTP 403 for the annotation archive on the day of the build (server side: "unable to read htaccess file"). The files are unchanged copies. 170 meetings, 97.4 hours.
