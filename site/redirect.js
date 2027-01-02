// Storybook used to be the whole site, so its old links go to where it lives now.
if (new URLSearchParams(location.search).has('path')) location.replace(`storybook/${location.search}`);
